"""
라벨 인쇄 – 템플릿 조회 FastAPI 라우터
경로: /api/label-print/templates/*
"""
import pyodbc
from fastapi import APIRouter, Depends, HTTPException, Query, Request

from common_db import get_db
from label_print.templates_db import fetch_templates_for_user

router = APIRouter(prefix="/api/label-print", tags=["라벨인쇄-템플릿"])


def _get_username(request: Request) -> str:
    from main import _get_current_session
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return session.get("username", "")


# ── 매장 사용자용 템플릿 목록 ─────────────────────────
@router.get("/templates/list")
def get_templates_for_user(
    request: Request,
    h_id:     str = Query(..., description="본사 ID"),
    s_id:     str = Query(..., description="브랜드 ID"),
    shop_id:  str = Query(..., description="매장 ID (ALL=본사 공통)"),
    category: str = Query("",  description="카테고리 필터 (선택)"),
    conn: pyodbc.Connection = Depends(get_db),
):
    _get_username(request)
    try:
        return fetch_templates_for_user(conn, h_id, s_id, shop_id, category=category)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"템플릿 조회 오류: {e}") from e
