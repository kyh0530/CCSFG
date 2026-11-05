"""
suser_dtl_rtv_router.py  –  직원 현황 API  [CCSFG 2026-10-23]
PB 원본: w_suser_dtl_rtv / DB: suser_dtl_rtv_db.py — '직원 내역 조회'만 ('직원 권한설정' 저장은 §25 S 결과 후)
권한: common_db.check_session_scope (매장 계정은 자기 매장만)
"""

import pyodbc
from fastapi import APIRouter, Depends, HTTPException, Query, Request

from common_db import check_session_scope, get_db
from business.suser_dtl_rtv_db import fetch_list

router = APIRouter(prefix="/api/suser-dtl", tags=["직원 현황"])


def _session(request: Request) -> dict:
    from main import _get_current_session   # 순환 참조 방지
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return session


@router.get("/list")
def get_list(request: Request, h_id: str = Query(..., description="본사 ID"), s_id: str = Query("", description="브랜드 ID"),
             shop_id: str = Query("ALL", description="매장 ID (ALL=전체)"),
             conn: pyodbc.Connection = Depends(get_db)):
    session = _session(request)
    if not h_id:
        raise HTTPException(status_code=400, detail="본사를 선택하세요.")
    check_session_scope(session, h_id, s_id or "", shop_id or "ALL")
    try:
        return fetch_list(conn, h_id, s_id or "", shop_id or "ALL")
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e
