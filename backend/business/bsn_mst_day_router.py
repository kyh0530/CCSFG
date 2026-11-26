"""
bsn_mst_day_router.py  -  일 매출 현황 API  [CCSFG 2026-11-26]
PB 원본: w_bsn_mst_day / DB: bsn_mst_day_db.py
  GET /api/bsn-mst-day/list   : 본 표 (매장 1곳·하루)
  GET /api/bsn-mst-day/detail : 주문 상세 (kind = goods 상품 · charge 결제 · dst 할인)
"""

import re

import pyodbc
from fastapi import APIRouter, Depends, HTTPException, Query, Request

from common_db import check_session_scope, get_db
from business import bsn_mst_day_db as db

router = APIRouter(prefix="/api/bsn-mst-day", tags=["일 매출 현황"])
_DT = re.compile(r"\d{4}-\d{2}-\d{2}")


def _session(request: Request) -> dict:
    from main import _get_current_session   # 순환 참조 방지
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return session


def _check(request: Request, h_id: str, s_id: str, shop_id: str, bsn_dt: str):
    session = _session(request)
    if not h_id:
        raise HTTPException(status_code=400, detail="본사를 선택하세요.")
    if not s_id:
        raise HTTPException(status_code=400, detail="브랜드를 선택하세요.")
    if not shop_id or shop_id == "ALL" or "," in shop_id:
        raise HTTPException(status_code=400, detail="매장을 선택하세요.")
    if not _DT.fullmatch(bsn_dt or ""):
        raise HTTPException(status_code=400, detail="날짜 형식 오류 (YYYY-MM-DD)")
    check_session_scope(session, h_id, s_id, shop_id)


@router.get("/list")
def get_list(request: Request, h_id: str = Query(...), s_id: str = Query(...), shop_id: str = Query(...),
             bsn_dt: str = Query(..., description="영업일 YYYY-MM-DD"), conn: pyodbc.Connection = Depends(get_db)):
    _check(request, h_id, s_id, shop_id, bsn_dt)
    try:
        return db.fetch_list(conn, h_id, s_id, shop_id, bsn_dt)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e


@router.get("/detail")
def get_detail(request: Request, kind: str = Query(..., description="goods·charge·dst"),
               h_id: str = Query(...), s_id: str = Query(...), shop_id: str = Query(...),
               bsn_dt: str = Query(...), bsn_no: int = Query(..., description="영수증 번호"),
               conn: pyodbc.Connection = Depends(get_db)):
    _check(request, h_id, s_id, shop_id, bsn_dt)
    if kind not in db.DW_DETAIL:
        raise HTTPException(status_code=400, detail="kind 는 goods·charge·dst 중 하나")
    try:
        return db.fetch_detail(conn, kind, h_id, s_id, shop_id, bsn_dt, bsn_no)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e
