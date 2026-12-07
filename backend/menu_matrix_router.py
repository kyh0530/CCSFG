"""
menu_matrix_router.py  -  [CCSFG 2026-12-07] 메뉴 성적표 API / DB: menu_matrix_db.py / 화면: MenuMatrix.jsx (상품 분석 › 메뉴 성적표 탭)
  GET /api/gd-matrix?h_id=&s_id=&shop_id=&fm_dt=&to_dt=&gdh_id=&gdmj_id=&gdmr_id=
범위: common_db.check_session_scope (매장 계정은 자기 매장만)
"""

from datetime import datetime

import pyodbc
from fastapi import APIRouter, Depends, HTTPException, Query, Request

from common_db import check_session_scope, get_db
from menu_matrix_db import fetch_matrix

router = APIRouter(prefix="/api/gd-matrix", tags=["메뉴 성적표"])


def _session(request: Request) -> dict:
    from main import _get_current_session   # 순환 참조 방지
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return session


@router.get("")
def get_matrix(
    request: Request,
    h_id: str = Query(..., description="본사 ID"),
    s_id: str = Query(..., description="브랜드 ID"),
    shop_id: str = Query("ALL", description="매장 ID (ALL=전체)"),
    fm_dt: str = Query(..., description="시작일 YYYY-MM-DD"),
    to_dt: str = Query(..., description="종료일 YYYY-MM-DD"),
    gdh_id: str = Query("", description="대분류"),
    gdmj_id: str = Query("", description="중분류"),
    gdmr_id: str = Query("", description="소분류"),
    conn: pyodbc.Connection = Depends(get_db),
):
    session = _session(request)
    if not s_id:
        raise HTTPException(status_code=400, detail="브랜드를 선택하세요.")
    check_session_scope(session, h_id, s_id, shop_id or "ALL")
    try:
        a = datetime.strptime(fm_dt, "%Y-%m-%d")
        b = datetime.strptime(to_dt, "%Y-%m-%d")
    except ValueError as e:
        raise HTTPException(status_code=400, detail="기간을 확인하세요.") from e
    if (b - a).days > 366:
        raise HTTPException(status_code=400, detail="기간은 1년까지 고를 수 있습니다.")
    try:
        return fetch_matrix(conn, h_id, s_id, shop_id or "ALL", fm_dt, to_dt, gdh_id, gdmj_id, gdmr_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"메뉴 성적표 조회 오류: {e}") from e
