"""
매장 매출 포지셔닝 라우터
모듈: m_shop_mgmt
API prefix: /api/shop-mgmt/positioning
"""
from fastapi import APIRouter, Depends, HTTPException, Query, Request
import pyodbc
from common_db import get_db
from analysis.shop_positioning_db import fetch_biz_avg_sales, fetch_positioning_data

router = APIRouter(prefix="/api/shop-mgmt/positioning", tags=["매장매출포지셔닝"])


def _get_username(request: Request) -> str:
    from main import _get_current_session
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return session.get("username", "")


@router.get("/biz-list")
def get_biz_list(
    request: Request,
    h_id: str = Query(..., description="본사 ID"),
    s_id: str = Query("ALL", description="브랜드 ID"),
    conn: pyodbc.Connection = Depends(get_db),
):
    """업종 목록 조회 (화면 진입 시 호출)"""
    _get_username(request)
    try:
        return fetch_biz_avg_sales(conn, h_id, s_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"업종 목록 조회 오류: {e}") from e


@router.get("/data")
def get_positioning_data(
    request: Request,
    h_id:    str = Query(..., description="본사 ID"),
    s_id:    str = Query(..., description="브랜드 ID"),
    shop_id: str = Query(..., description="매장 ID"),
    ym:      str = Query(..., description="조회 년월 (YYYYMM)"),
    prev_ym: str = Query("", description="대비 년월 (YYYYMM, 미입력시 전월)"),
    conn: pyodbc.Connection = Depends(get_db),
):
    """매출 포지셔닝 통합 조회
       - 업종별 평균 매출 마스터 (본사→ALL fallback)
       - 내 매장 당월/대비월 매출 + 빌단가
       - 최근 6개월 추이
    """
    _get_username(request)
    try:
        return fetch_positioning_data(conn, h_id, s_id, shop_id, ym, prev_ym=prev_ym)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"매출 포지셔닝 조회 오류: {e}") from e
