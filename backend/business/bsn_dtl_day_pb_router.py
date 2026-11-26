"""
bsn_dtl_day_pb_router.py  -  일 매출 상세 현황 API (PB 양식)  [CCSFG 2026-11-26]
PB 원본: w_bsn_dtl_day / DB: bsn_dtl_day_pb_db.py
  GET /api/bsn-dtl-day-pb/goods  : 상품 탭 (매장 전체 가능, 기간)
  GET /api/bsn-dtl-day-pb/day    : 결제(kind=charge)·할인(kind=dst) 탭 (매장 1곳, 하루)
"""

import re

import pyodbc
from fastapi import APIRouter, Depends, HTTPException, Query, Request

from common_db import check_session_scope, get_db
from business import bsn_dtl_day_pb_db as db

router = APIRouter(prefix="/api/bsn-dtl-day-pb", tags=["일 매출 상세 현황"])
_DT = re.compile(r"\d{4}-\d{2}-\d{2}")


def _session(request: Request) -> dict:
    from main import _get_current_session   # 순환 참조 방지
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return session


def _check(request: Request, h_id: str, s_id: str, shop_id: str, *dts):
    session = _session(request)
    if not h_id:
        raise HTTPException(status_code=400, detail="본사를 선택하세요.")
    if not s_id:
        raise HTTPException(status_code=400, detail="브랜드를 선택하세요.")
    for v in dts:
        if not _DT.fullmatch(v or ""):
            raise HTTPException(status_code=400, detail="날짜 형식 오류 (YYYY-MM-DD)")
    check_session_scope(session, h_id, s_id, shop_id or "ALL")


@router.get("/goods")
def get_goods(request: Request, h_id: str = Query(...), s_id: str = Query(...), shop_id: str = Query("ALL"),
              fm_dt: str = Query(...), to_dt: str = Query(...), conn: pyodbc.Connection = Depends(get_db)):
    _check(request, h_id, s_id, shop_id, fm_dt, to_dt)
    try:
        return db.fetch_goods(conn, h_id, s_id, shop_id or "ALL", fm_dt, to_dt)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e


@router.get("/day")
def get_day(request: Request, kind: str = Query(..., description="charge 결제 · dst 할인"),
            h_id: str = Query(...), s_id: str = Query(...), shop_id: str = Query(...),
            bsn_dt: str = Query(...), conn: pyodbc.Connection = Depends(get_db)):
    _check(request, h_id, s_id, shop_id, bsn_dt)
    if kind not in ("charge", "dst"):
        raise HTTPException(status_code=400, detail="kind 는 charge·dst 중 하나")
    if not shop_id or shop_id == "ALL" or "," in shop_id:
        raise HTTPException(status_code=400, detail="매장을 선택하세요.")   # PB f_msg 401
    try:
        return db.fetch_day(conn, kind, h_id, s_id, shop_id, bsn_dt)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e
