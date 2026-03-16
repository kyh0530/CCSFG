"""
stt_bsn_mst_compare_router.py  –  기간 대비 분석 API 라우터
- GET /api/stt/bsn-compare : 기준기간 vs 대비기간 매출 비교 데이터 조회
"""

import pyodbc
from fastapi import APIRouter, Depends, HTTPException, Query, Request
from common_db import get_db
from business.stt_bsn_mst_compare_db import fetch_bsn_compare

router = APIRouter(prefix="/api/stt", tags=["통계-기간대비분석"])


def _get_username(request: Request) -> str:
    """세션에서 사용자 ID 가져오기"""
    from main import _get_current_session
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return session.get("username", "")


@router.get("/bsn-compare")
def get_bsn_compare(
    request: Request,
    h_id: str = Query(..., description="본사 ID"),
    fm_dt: str = Query(..., description="기준 시작일 (YYYY-MM-DD)"),
    to_dt: str = Query(..., description="기준 종료일 (YYYY-MM-DD)"),
    fm_dt2: str = Query(..., description="대비 시작일 (YYYY-MM-DD)"),
    to_dt2: str = Query(..., description="대비 종료일 (YYYY-MM-DD)"),
    s_id: str = Query("", description="브랜드 ID (빈값=전체)"),
    b_id: str = Query("", description="지사 ID (빈값=전체)"),
    shop_id: str = Query("ALL", description="매장 ID (ALL=전체)"),
    conn: pyodbc.Connection = Depends(get_db),
):
    """
    기간 대비 분석 데이터 조회

    기준기간(fm_dt~to_dt)과 대비기간(fm_dt2~to_dt2)의 매출을 매장별로 비교.
    VAT 계산(제외/포함)은 프론트엔드에서 처리.
    """
    _get_username(request)  # 인증 확인

    if not h_id:
        raise HTTPException(status_code=400, detail="본사를 선택하세요.")

    try:
        data = fetch_bsn_compare(
            conn, h_id, s_id, b_id, shop_id,
            fm_dt, to_dt, fm_dt2, to_dt2,
        )
        return {"data": data}
    except Exception as e:
        raise HTTPException(
            status_code=500,
            detail=f"기간 대비 분석 조회 오류: {e}",
        ) from e
