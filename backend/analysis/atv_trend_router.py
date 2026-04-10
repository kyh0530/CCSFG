"""
atv_trend_router.py  -  객단가(ATV) 트렌드 분석 API 라우터
- 조회 전용 화면
- DB 쿼리는 atv_trend_db.py에 분리
- Depends(get_db) 패턴으로 DB 연결 관리
"""

import pyodbc
from fastapi import APIRouter, Depends, HTTPException, Query, Request
from common_db import get_db
from analysis.atv_trend_db import fetch_atv_data

router = APIRouter(prefix="/api/atv-trend", tags=["객단가트렌드"])


def _get_username(request: Request) -> str:
    """세션에서 사용자 ID 가져오기"""
    from main import _get_current_session   # 순환 참조 방지
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return session.get("username", "")


@router.get("/data")
def get_atv_data(
    request: Request,
    h_id:    str = Query(...,   description="본사 ID"),
    s_id:    str = Query(...,   description="브랜드 ID"),
    shop_id: str = Query("ALL", description="매장 ID (ALL=전체)"),
    fm_dt:   str = Query(...,   description="시작일 (YYYY-MM-DD)"),
    to_dt:   str = Query(...,   description="종료일 (YYYY-MM-DD)"),
    conn: pyodbc.Connection = Depends(get_db),
):
    """객단가 트렌드 분석 데이터 일괄 조회"""
    _get_username(request)

    try:
        return fetch_atv_data(conn, h_id, s_id, shop_id, fm_dt, to_dt)
    except Exception as e:
        import traceback
        tb = traceback.format_exc()
        raise HTTPException(status_code=500, detail=f"객단가 트렌드 조회 오류: {e}\n{tb}") from e
