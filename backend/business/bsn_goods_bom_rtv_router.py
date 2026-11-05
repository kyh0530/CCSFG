"""
bsn_goods_bom_rtv_router.py  –  레시피 분석 API
PB 원본: w_bsn_goods_bom_rtv / DB: bsn_goods_bom_rtv_db.py
"""

import re

import pyodbc
from fastapi import APIRouter, Depends, HTTPException, Query, Request

from common_db import get_db
from business.bsn_goods_bom_rtv_db import fetch_list

router = APIRouter(prefix="/api/goods-bom", tags=["레시피 분석"])
_DT = re.compile(r"\d{4}-\d{2}-\d{2}")


def _get_username(request: Request) -> str:
    from main import _get_current_session   # 순환 참조 방지
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return session.get("username", "")


@router.get("/list")
def get_list(request: Request,
             kind: str = Query("gd", description="gd=상품-재료내역, bom=재료-상품내역"),
             h_id: str = Query(...), s_id: str = Query(""), shop_id: str = Query("ALL"),
             fm_dt: str = Query(...), to_dt: str = Query(...), conn: pyodbc.Connection = Depends(get_db)):
    _get_username(request)
    if kind not in ("gd", "bom"):
        raise HTTPException(status_code=400, detail="탭 구분 오류")
    if not h_id:
        raise HTTPException(status_code=400, detail="본사를 선택하세요.")     # PB f_msg(403)
    if not s_id:
        raise HTTPException(status_code=400, detail="브랜드를 선택하세요.")   # PB f_msg(402)
    if not (_DT.fullmatch(fm_dt) and _DT.fullmatch(to_dt)):
        raise HTTPException(status_code=400, detail="기간 형식 오류 (YYYY-MM-DD)")
    try:
        return fetch_list(conn, kind, h_id, s_id, shop_id or "ALL", fm_dt, to_dt)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e
