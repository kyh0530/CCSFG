"""
라벨 인쇄 – 상품 조회 FastAPI 라우터
경로: /api/label-print/products/*
"""
import pyodbc
from fastapi import APIRouter, Depends, HTTPException, Query, Request

from common_db import get_db
from label_print.label_print_db import fetch_label_products

router = APIRouter(prefix="/api/label-print", tags=["라벨인쇄"])


def _get_username(request: Request) -> str:
    """세션에서 사용자 ID 가져오기 (순환 참조 방지용 내부 import)."""
    from main import _get_current_session
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return session.get("username", "")


# ── 상품 목록 조회 ─────────────────────────────────────
@router.get("/products/list")
def get_label_products(
    request: Request,
    h_id:      str = Query(...,  description="본사 ID"),
    s_id:      str = Query(...,  description="브랜드 ID"),
    shop_id:   str = Query(...,  description="매장 ID (ALL=본사 공통 상품)"),
    gdh_id:    str = Query("",   description="대분류 ID (선택)"),
    gdmj_id:   str = Query("",   description="중분류 ID (선택)"),
    gdmr_id:   str = Query("",   description="소분류 ID (선택)"),
    keyword:   str = Query("",   description="상품명/바코드 부분일치"),
    date_type: str = Query("",   description="기준일 타입: ''|'reg'|'upd'"),
    date_from: str = Query("",   description="기간 시작 YYYY-MM-DD"),
    date_to:   str = Query("",   description="기간 종료 YYYY-MM-DD"),
    conn: pyodbc.Connection = Depends(get_db),
):
    _get_username(request)
    try:
        return fetch_label_products(
            conn, h_id, s_id, shop_id,
            gdh_id=gdh_id, gdmj_id=gdmj_id, gdmr_id=gdmr_id,
            keyword=keyword,
            date_type=date_type, date_from=date_from, date_to=date_to,
        )
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"상품 조회 오류: {e}") from e
