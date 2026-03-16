"""
품절상품 관리 - FastAPI 라우터
/api/goods-soldout-mng 경로
"""
import pyodbc
from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import BaseModel
from typing import List

from common_db import get_db
from master_data.goods_soldout_mng_db import fetch_soldout_list, save_soldout

router = APIRouter(prefix="/api/goods-soldout-mng", tags=["품절상품관리"])


def _get_username(request: Request) -> str:
    """세션에서 사용자 ID 가져오기"""
    from main import _get_current_session
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return session.get("username", "")


# ── 품절상품 목록 조회 ──
@router.get("/list")
def get_soldout_list(
    request: Request,
    h_id:    str = Query(..., description="본사 ID"),
    s_id:    str = Query(..., description="브랜드 ID"),
    shop_id: str = Query(..., description="매장 ID"),
    conn: pyodbc.Connection = Depends(get_db),
):
    _get_username(request)
    try:
        return fetch_soldout_list(conn, h_id, s_id, shop_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"품절상품 조회 오류: {e}") from e


# ── 저장 ──
class SoldoutSaveRequest(BaseModel):
    rows: List[dict]

@router.post("/save")
def save_soldout_data(
    request: Request,
    body: SoldoutSaveRequest,
    conn: pyodbc.Connection = Depends(get_db),
):
    username = _get_username(request)
    if not body.rows:
        raise HTTPException(status_code=400, detail="저장할 데이터가 없습니다.")
    try:
        return save_soldout(conn, body.rows, username)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"저장 오류: {e}") from e
