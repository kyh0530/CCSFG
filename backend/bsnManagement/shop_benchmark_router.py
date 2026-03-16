"""
점포 벤치마크 분석 — FastAPI 라우터
"""
import pyodbc
from fastapi import APIRouter, Depends, HTTPException, Query, Request
from common_db import get_db
from bsnManagement.shop_benchmark_db import fetch_shop_benchmark

router = APIRouter(prefix="/api/business", tags=["shop-benchmark"])


def _get_username(request: Request) -> str:
    """세션에서 사용자 ID 가져오기"""
    from main import _get_current_session
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return session.get("username", "")


@router.get("/shop-benchmark")
def get_shop_benchmark(
    request: Request,
    h_id:       str = Query(..., description="본사 ID"),
    s_id:       str = Query("",  description="브랜드 ID"),
    b_id:       str = Query("",  description="지사 ID"),
    fm_dt:      str = Query(..., description="기준 시작일 YYYY-MM-DD"),
    to_dt:      str = Query(..., description="기준 종료일 YYYY-MM-DD"),
    cmp_fm_dt:  str = Query(..., description="비교 시작일 YYYY-MM-DD"),
    cmp_to_dt:  str = Query(..., description="비교 종료일 YYYY-MM-DD"),
    conn: pyodbc.Connection = Depends(get_db),
):
    """매장 벤치마크 데이터 조회 (KPI + 매장별 상세)"""
    _get_username(request)
    try:
        return fetch_shop_benchmark(conn, h_id, s_id, b_id,
                                    fm_dt, to_dt, cmp_fm_dt, cmp_to_dt)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"벤치마크 조회 오류: {e}") from e
