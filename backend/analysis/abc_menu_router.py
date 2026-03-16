"""
abc_menu_router.py  –  ABC 상품 분석 API 라우터

PB 원본: w_abc_menu
- 조회 전용 화면
- DB 쿼리는 abc_menu_db.py에 분리
- Depends(get_db) 패턴으로 DB 연결 관리
"""

import pyodbc
from fastapi import APIRouter, Depends, HTTPException, Query, Request
from common_db import get_db
from analysis.abc_menu_db import fetch_abc_menu, fetch_abc_summary

router = APIRouter(prefix="/api/abc-menu", tags=["ABC매출분석"])


def _get_username(request: Request) -> str:
    """세션에서 사용자 ID 가져오기"""
    from main import _get_current_session
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return session.get("username", "")


@router.get("/list")
def get_abc_menu_list(
    request: Request,
    h_id:    str = Query(...,    description="본사 ID"),
    s_id:    str = Query("",    description="브랜드 ID (빈값=전체)"),
    b_id:    str = Query("",    description="지사 ID (빈값=전체)"),
    shop_id: str = Query("ALL", description="매장 ID (ALL=전체)"),
    fm_dt:   str = Query(...,    description="시작일 (YYYY-MM-DD)"),
    to_dt:   str = Query(...,    description="종료일 (YYYY-MM-DD)"),
    conn: pyodbc.Connection = Depends(get_db),
):
    """메뉴별 ABC 등급 분석 목록"""
    _get_username(request)  # 인증 확인

    try:
        return fetch_abc_menu(conn, h_id, s_id, b_id, shop_id, fm_dt, to_dt)
    except Exception as e:
        raise HTTPException(
            status_code=500,
            detail=f"ABC 메뉴 분석 조회 오류: {e}",
        ) from e


@router.get("/summary")
def get_abc_summary(
    request: Request,
    h_id:    str = Query(...,    description="본사 ID"),
    s_id:    str = Query("",    description="브랜드 ID (빈값=전체)"),
    b_id:    str = Query("",    description="지사 ID (빈값=전체)"),
    shop_id: str = Query("ALL", description="매장 ID (ALL=전체)"),
    fm_dt:   str = Query(...,    description="시작일 (YYYY-MM-DD)"),
    to_dt:   str = Query(...,    description="종료일 (YYYY-MM-DD)"),
    conn: pyodbc.Connection = Depends(get_db),
):
    """등급별 요약 통계 (핵심 지표 카드용)"""
    _get_username(request)  # 인증 확인

    try:
        return fetch_abc_summary(conn, h_id, s_id, b_id, shop_id, fm_dt, to_dt)
    except Exception as e:
        raise HTTPException(
            status_code=500,
            detail=f"ABC 등급 요약 조회 오류: {e}",
        ) from e
