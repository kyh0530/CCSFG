"""
bsn_mst_term_router.py – 기간별 분석 API 라우터
- /api/bsn-mst-term?tab_type=week|weekday|month|quarter
"""

import pyodbc
from fastapi import APIRouter, Depends, HTTPException, Query, Request
from common_db import get_db
from business.bsn_mst_term_db import (
    fetch_term_week,
    fetch_term_weekday,
    fetch_term_month,
    fetch_term_quarter,
)

router = APIRouter(prefix="/api/bsn-mst-term", tags=["bsn_mst_term"])


def _get_username(request: Request) -> str:
    from main import _get_current_session
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="로그인이 필요합니다.")
    return session.get("username", "")


@router.get("")
def get_term_data(
    request: Request,
    tab_type: str = Query(..., description="week | weekday | month | quarter"),
    h_id: str = Query(...),
    s_id: str = Query(...),
    shop_id: str = Query("ALL"),
    fm_dt: str = Query(...),
    to_dt: str = Query(...),
    datefirst: int = Query(7, description="주차시작요일: 7=일요일, 1=월요일 (week 탭 전용)"),
    conn: pyodbc.Connection = Depends(get_db),
):
    """기간별 매출 조회 – tab_type에 따라 주별/요일별/월별/분기별 분기"""
    _get_username(request)  # 인증 확인

    if not h_id or not s_id:
        raise HTTPException(status_code=400, detail="본부/지사 정보가 필요합니다.")

    try:
        if tab_type == "week":
            data = fetch_term_week(conn, h_id, s_id, shop_id, fm_dt, to_dt, datefirst)
        elif tab_type == "weekday":
            data = fetch_term_weekday(conn, h_id, s_id, shop_id, fm_dt, to_dt)
        elif tab_type == "month":
            data = fetch_term_month(conn, h_id, s_id, shop_id, fm_dt, to_dt)
        elif tab_type == "quarter":
            data = fetch_term_quarter(conn, h_id, s_id, shop_id, fm_dt, to_dt)
        else:
            raise HTTPException(status_code=400, detail=f"잘못된 tab_type: {tab_type}")

        return {"data": data}
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"기간별 분석 조회 오류: {e}") from e
