"""
stt_bsn_mst_router.py  –  마감 매출 분석 API 라우터

PB 원본: w_stt_bsn_mst (ERP 전송 기능 제거)
- 조회 전용 화면
- DB 쿼리는 stt_bsn_mst_db.py에 분리
- Depends(get_db) 패턴으로 DB 연결 관리
"""

import pyodbc
from fastapi import APIRouter, Depends, HTTPException, Query, Request
from common_db import get_db
from business.stt_bsn_mst_db import fetch_stt_bsn_mst

router = APIRouter(prefix="/api", tags=["stt_bsn_mst"])


def _get_username(request: Request) -> str:
    """세션에서 사용자 ID 가져오기"""
    from main import _get_current_session
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return session.get("username", "")


@router.get("/stt-bsn-mst")
def get_stt_bsn_mst(
    request: Request,
    h_id: str = Query(..., description="본사 ID"),
    s_id: str = Query("", description="브랜드 ID (빈값=전체)"),
    b_id: str = Query("", description="지사 ID (빈값=전체)"),
    shop_id: str = Query("ALL", description="매장 ID (ALL=전체)"),
    fm_dt: str = Query(..., description="시작일 (YYYY-MM-DD)"),
    to_dt: str = Query(..., description="종료일 (YYYY-MM-DD)"),
    conn: pyodbc.Connection = Depends(get_db),
):
    """마감 매출 분석 조회"""
    _get_username(request)  # 인증 확인

    try:
        return fetch_stt_bsn_mst(conn, h_id, s_id, b_id, shop_id, fm_dt, to_dt)
    except Exception as e:
        raise HTTPException(
            status_code=500,
            detail=f"마감 매출 조회 오류: {e}",
        ) from e
