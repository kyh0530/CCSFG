"""
sssg_analysis_router.py  –  SSSG 동일점포 매출 성장률 API 라우터
- /api/sssg_analysis/all  →  단일 엔드포인트 (summary + monthly + shops 한 번에)
- 기존 /summary, /monthly, /shops 엔드포인트 제거 (프론트도 /all 으로 통일)
"""

import pyodbc
from fastapi import APIRouter, Depends, HTTPException, Query, Request
from common_db import get_db
from bsnManagement.sssg_analysis_db import fetch_sssg_all

router = APIRouter(prefix="/api/sssg_analysis", tags=["sssg_analysis"])


def _get_username(request: Request) -> str:
    from main import _get_current_session
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return session.get("username", "")


@router.get("/all")
def get_all(
    request: Request,
    h_id:       str = Query(...,   description="본사 ID"),
    s_id:       str = Query("",   description="브랜드 ID"),
    b_id:       str = Query("",   description="지사 ID"),
    shop_id:    str = Query("ALL", description="매장 ID (ALL=전체, 동일점포 분석이므로 ALL 허용)"),
    fm_dt:      str = Query(...,   description="기준기간 시작일 (YYYY-MM-DD)"),
    to_dt:      str = Query(...,   description="기준기간 종료일 (YYYY-MM-DD)"),
    cmp_fm_dt:  str = Query(...,   description="비교기간 시작일 (YYYY-MM-DD)"),
    cmp_to_dt:  str = Query(...,   description="비교기간 종료일 (YYYY-MM-DD)"),
    conn: pyodbc.Connection = Depends(get_db),
):
    """SSSG 전체 데이터 (summary + monthly + shops) 단일 쿼리로 반환"""
    _get_username(request)
    try:
        return fetch_sssg_all(conn, h_id, s_id, b_id, shop_id,
                              fm_dt, to_dt, cmp_fm_dt, cmp_to_dt)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"SSSG 조회 오류: {e}") from e
