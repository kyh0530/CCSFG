"""
태블릿 상품 관리 - FastAPI 라우터
/api/goods-tablet-cret 경로
"""
import pyodbc
from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import BaseModel
from typing import List

from common_db import get_db
from master_data.goods_tablet_cret_db import (
    fetch_goods_tablet_list,
    save_goods_tablet,
)

router = APIRouter(prefix="/api/goods-tablet-cret", tags=["태블릿상품관리"])


def _get_username(request: Request) -> str:
    from main import _get_current_session
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return session.get("username", "")


# ── 태블릿 상품 목록 조회 ──
@router.get("/list")
def get_list(
    request: Request,
    h_id:    str = Query(...,  description="본사 ID"),
    s_id:    str = Query(...,  description="브랜드 ID"),
    shop_id: str = Query(...,  description="매장 ID"),
    live_yn: str = Query("",   description="'Y'=노출, 'N'=비노출, ''=전체"),
    conn: pyodbc.Connection = Depends(get_db),
):
    _get_username(request)
    try:
        return fetch_goods_tablet_list(conn, h_id, s_id, shop_id, live_yn)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e


# ── 저장 ──
class SaveRequest(BaseModel):
    h_id: str
    s_id: str
    shop_id: str
    rows: List[dict]


@router.post("/save")
def post_save(
    request: Request,
    body: SaveRequest,
    conn: pyodbc.Connection = Depends(get_db),
):
    username = _get_username(request)
    if not body.rows:
        raise HTTPException(status_code=400, detail="저장할 데이터가 없습니다.")
    try:
        return save_goods_tablet(conn, body.h_id, body.s_id, body.shop_id,
                                  body.rows, username)
    except ValueError as e:   # 입력값 오류 (순서 숫자 아님·옛 화면) — 커밋 전이라 반납 시 롤백
        raise HTTPException(status_code=400, detail=str(e)) from e
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"저장 오류: {e}") from e
