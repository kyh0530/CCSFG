"""
weather_router.py
날씨 조회 - API 라우터 (DB 읽기 전용)
"""
import pyodbc
from fastapi import APIRouter, Depends, Request, HTTPException

from common_db import get_db
from weather_db import fetch_user_stn_id, fetch_latest_weather, fetch_weather_stations

router = APIRouter(prefix="/api/weather", tags=["날씨"])


def _get_session(request: Request) -> dict:
    from main import _get_current_session
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="로그인이 필요합니다.")
    return session


@router.get("/today")
def get_today_weather(
    request: Request,
    conn: pyodbc.Connection = Depends(get_db),
):
    """
    최신 날씨 조회 (메인화면 위젯용)
    - DB에서 최신 1건 읽기 (실시간 또는 확정)
    - source: 'realtime' = 실시간, 'db' = ASOS 확정
    """
    session = _get_session(request)

    stn_id = fetch_user_stn_id(
        conn,
        ccu_st=session.get("ccu_st", ""),
        h_id=session.get("h_id", ""),
        s_id=session.get("s_id", ""),
        b_id=session.get("b_id", ""),
        shop_id=session.get("shop_id", ""),
    )

    return fetch_latest_weather(conn, stn_id)


@router.get("/stations")
def get_stations(
    request: Request,
    conn: pyodbc.Connection = Depends(get_db),
):
    """기상관측소 목록 (매장 등록 화면 드롭다운용)"""
    _get_session(request)
    try:
        return fetch_weather_stations(conn)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"관측소 목록 조회 오류: {e}") from e
