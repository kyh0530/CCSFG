"""
매장 손익 시뮬레이터 라우터
모듈: m_shop_mgmt
API prefix: /api/shop-mgmt/pnl-sim
"""
from fastapi import APIRouter, Depends, HTTPException, Query, Request
import pyodbc
from common_db import get_db
from analysis.shop_pnl_sim_db import fetch_sim_data, fetch_biz_cost_list

router = APIRouter(prefix="/api/shop-mgmt/pnl-sim", tags=["매장손익시뮬레이터"])


def _get_username(request: Request) -> str:
    from main import _get_current_session
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return session.get("username", "")


@router.get("/biz-list")
def get_biz_list(
    request: Request,
    h_id: str = Query("ALL", description="본사 ID (ALL=표준마스터)"),
    s_id: str = Query("ALL", description="브랜드 ID (ALL=표준마스터)"),
    conn: pyodbc.Connection = Depends(get_db),
):
    """업종별 비용비율 목록 조회
       본사(h_id, s_id) 설정이 있으면 해당 데이터, 없으면 ALL/ALL fallback
    """
    _get_username(request)
    try:
        return fetch_biz_cost_list(conn, h_id, s_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"비용비율 조회 오류: {e}") from e


@router.get("/data")
def get_sim_data(
    request: Request,
    h_id:    str = Query(...,   description="본사 ID"),
    s_id:    str = Query(...,   description="브랜드 ID"),
    shop_id: str = Query(...,   description="매장 ID"),
    ym:      str = Query(...,   description="조회 년월 (YYYYMM)"),
    conn: pyodbc.Connection = Depends(get_db),
):
    """시뮬레이터 데이터 통합 조회
       비용비율(본사→ALL fallback) + 당월/전월 매출 + 실제비용
    """
    _get_username(request)
    try:
        return fetch_sim_data(conn, h_id, s_id, shop_id, ym)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"시뮬레이션 데이터 조회 오류: {e}") from e
