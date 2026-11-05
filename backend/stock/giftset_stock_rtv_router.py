"""
giftset_stock_rtv_router.py  –  선물세트 재고분석 API  [CCSFG 2026-10-28]
PB 원본: w_hq_goods_bom_giftset_rtv / DB: giftset_stock_rtv_db.py
  GET /api/giftset-stock/list?h_id=&live_all=      선물세트 목록(실시간 재고)
  GET /api/giftset-stock/sales?h_id=&gd_id=&fm_dt=&to_dt=   고른 선물세트의 매장·상품별 판매 (기간 없으면 오늘까지 — 판매수량 조회 탭)
권한: 로그인 + 계정 범위(common_db.check_session_scope) — 본사 공통 자료(PB 는 본사만 고름, f_msg 403)
"""

import re
from datetime import date

import pyodbc
from fastapi import APIRouter, Depends, HTTPException, Query, Request

from common_db import check_session_scope, get_db
from stock.giftset_stock_rtv_db import fetch_list, fetch_sales

router = APIRouter(prefix="/api/giftset-stock", tags=["선물세트 재고분석"])
_DT = re.compile(r"\d{4}-\d{2}-\d{2}")


def _session(request: Request) -> dict:
    from main import _get_current_session   # 순환 참조 방지
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return session


def _scope(request: Request, h_id: str):
    session = _session(request)
    if not h_id:
        raise HTTPException(status_code=400, detail="본사를 선택하세요.")   # PB f_msg(403)
    check_session_scope(session, h_id, str(session.get("s_id") or ""), str(session.get("shop_id") or "ALL"))


@router.get("/list")
def get_list(request: Request, h_id: str = Query(..., description="본사 ID"),
             live_all: bool = Query(False, description="전체 조회(사용 안 함 포함, PB cbx_1)"),
             conn: pyodbc.Connection = Depends(get_db)):
    _scope(request, h_id)
    try:
        return fetch_list(conn, h_id, live_all)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e


@router.get("/sales")
def get_sales(request: Request, h_id: str = Query(..., description="본사 ID"), gd_id: str = Query(..., description="선물세트 ID"),
              fm_dt: str = Query("", description="기간별 판매 시작일 (비우면 오늘까지 판매수량)"), to_dt: str = Query(""),
              conn: pyodbc.Connection = Depends(get_db)):
    _scope(request, h_id)
    if not gd_id.strip():
        raise HTTPException(status_code=400, detail="선물세트를 고르세요.")
    if fm_dt or to_dt:
        if not (_DT.fullmatch(fm_dt) and _DT.fullmatch(to_dt)):
            raise HTTPException(status_code=400, detail="기간 형식 오류 (YYYY-MM-DD)")
        if fm_dt > to_dt:
            raise HTTPException(status_code=400, detail="시작일이 종료일보다 늦습니다.")
    try:
        if fm_dt:
            return fetch_sales(conn, h_id, gd_id.strip(), fm_dt=fm_dt, to_dt=to_dt)
        return fetch_sales(conn, h_id, gd_id.strip(), bsn_dt=date.today().isoformat())
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e
