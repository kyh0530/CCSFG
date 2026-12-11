"""
bsn_mst_term_analysis_router.py  –  기간 대비 분석 API
PB 원본: w_bsn_mst_term_analysis / DB: bsn_mst_term_analysis_db.py
"""

import pyodbc
from fastapi import APIRouter, Depends, HTTPException, Query, Request

from common_db import get_db, require_session_scope
from business.bsn_mst_term_analysis_db import fetch_term

router = APIRouter(prefix="/api/bsn-mst-term-analysis", tags=["기간 대비 분석"])


def _get_username(request: Request) -> str:
    from main import _get_current_session   # 순환 참조 방지
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return session.get("username", "")


@router.get("/list")
def get_list(
    request: Request,
    h_id:    str = Query(...,   description="본사 ID"),
    s_id:    str = Query(...,   description="브랜드 ID"),
    shop_id: str = Query("ALL", description="매장 ID (ALL=전체)"),
    kind:    str = Query(...,   description="week / month / year"),
    base_dt: str = Query(...,   description="기준일 YYYY-MM-DD"),
    conn: pyodbc.Connection = Depends(get_db),
):
    require_session_scope(request, h_id, s_id, shop_id)
    if kind not in ("week", "month", "year"):
        raise HTTPException(status_code=400, detail="기간 종류 오류")
    if not s_id:
        raise HTTPException(status_code=400, detail="브랜드를 선택하세요.")
    try:
        return fetch_term(conn, h_id, s_id, shop_id, kind, base_dt)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e
