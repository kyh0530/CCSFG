"""
business/common_router.py  –  공통 드롭다운 API 라우터
- GET /api/business/headquarters : 본사 목록
- GET /api/business/subsidiaries : 브랜드 목록
- GET /api/business/branches     : 지사 목록
- GET /api/business/shops        : 매장 목록

PageToolbar.jsx 캐스케이드 드롭다운에서 호출.
기존 business_router.py의 드롭다운 부분을 그대로 분리.
"""

import pyodbc
from fastapi import APIRouter, Depends, HTTPException, Query
from common_db import get_db
from common_shop_db import (
    fetch_headquarters,
    fetch_subsidiaries,
    fetch_branches,
    fetch_shops,
)

router = APIRouter(prefix="/api/business", tags=["공통드롭다운"])


@router.get("/headquarters")
def get_headquarters(
    p_id: str = Query("", description="파트너 ID (ccu_st=P일 때)"),
    conn: pyodbc.Connection = Depends(get_db),
):
    """본사 목록 (h_id 드롭다운)"""
    try:
        return fetch_headquarters(conn=conn, p_id=p_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"본사 목록 조회 오류: {e}") from e


@router.get("/subsidiaries")
def get_subsidiaries(
    h_id: str = Query("", description="본사 ID"),
    p_id: str = Query("", description="파트너 ID"),
    conn: pyodbc.Connection = Depends(get_db),
):
    """브랜드 목록 (s_id 드롭다운)"""
    try:
        return fetch_subsidiaries(conn=conn, h_id=h_id, p_id=p_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"브랜드 목록 조회 오류: {e}") from e


@router.get("/branches")
def get_branches(
    h_id: str = Query(..., description="본사 ID"),
    s_id: str = Query(..., description="브랜드 ID"),
    conn: pyodbc.Connection = Depends(get_db),
):
    """지사 목록 (b_id 드롭다운)"""
    try:
        return fetch_branches(conn=conn, h_id=h_id, s_id=s_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"지사 목록 조회 오류: {e}") from e


@router.get("/shops")
def get_shops(
    h_id: str = Query(..., description="본사 ID"),
    s_id: str = Query(..., description="브랜드 ID"),
    b_id: str = Query("", description="지사 ID"),
    conn: pyodbc.Connection = Depends(get_db),
):
    """매장 목록 (shop_id 드롭다운)"""
    try:
        return fetch_shops(conn=conn, h_id=h_id, s_id=s_id, b_id=b_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"매장 목록 조회 오류: {e}") from e
