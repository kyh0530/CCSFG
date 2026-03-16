"""
푸드코트마감 조회 - FastAPI 라우터
화면명: FoodcourtSttRtv (기타관리 - 푸드코트마감 조회)
PB 원본: w_foodcourt_stt_rtv
"""
import pyodbc
from fastapi import APIRouter, Depends, HTTPException, Query, Request
from common_db import get_db
from etcRtv.FoodcourtSttRtv_db import fetch_foodcourt_gdmj_day_stt

router = APIRouter(prefix="/api/etcRtv/foodcourtStt", tags=["푸드코트마감 조회"])


def _get_username(request: Request) -> str:
    """세션에서 사용자 ID 가져오기"""
    from main import _get_current_session
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return session.get("username", "")


# ─────────────────────────────────────────────
# 탭1: 결산 현황 (크로스탭)
# ─────────────────────────────────────────────
@router.get("/gdmjDayStt")
def get_gdmj_day_stt(
    request: Request,
    h_id:    str = Query(...,   description="본사 ID"),
    s_id:    str = Query(...,   description="브랜드 ID"),
    shop_id: str = Query("ALL", description="매장 ID"),
    fm_dt:   str = Query(...,   description="시작일 YYYY-MM-DD"),
    to_dt:   str = Query(...,   description="종료일 YYYY-MM-DD"),
    conn: pyodbc.Connection = Depends(get_db),
):
    _get_username(request)
    try:
        return fetch_foodcourt_gdmj_day_stt(conn, h_id, s_id, shop_id, fm_dt, to_dt)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"결산 현황 조회 오류: {e}") from e
