"""
bsn_dst_term_pb_router.py  -  할인 분석 API (PB 양식)  [CCSFG 2026-11-26]
PB 원본: w_bsn_dst_term / DB: bsn_dst_term_pb_db.py
  GET /api/bsn-dst-term-pb/list?kind=dst·day·dstmr·emp·goods·bm&sbd_st=A·S
"""

import re

import pyodbc
from fastapi import APIRouter, Depends, HTTPException, Query, Request

from common_db import check_session_scope, get_db
from business import bsn_dst_term_pb_db as db

router = APIRouter(prefix="/api/bsn-dst-term-pb", tags=["할인 분석"])
_DT = re.compile(r"\d{4}-\d{2}-\d{2}")


@router.get("/list")
def get_list(request: Request, kind: str = Query(...), h_id: str = Query(...), s_id: str = Query(...),
             shop_id: str = Query("ALL"), sbd_st: str = Query("A", description="A 전체 조회 · S 서비스만 조회"),
             fm_dt: str = Query(...), to_dt: str = Query(...), conn: pyodbc.Connection = Depends(get_db)):
    from main import _get_current_session   # 순환 참조 방지
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    if kind not in db.DW:
        raise HTTPException(status_code=400, detail="kind 값 오류")
    if sbd_st not in ("A", "S"):
        raise HTTPException(status_code=400, detail="sbd_st 는 A·S 중 하나")
    if not h_id:
        raise HTTPException(status_code=400, detail="본사를 선택하세요.")
    if not s_id:
        raise HTTPException(status_code=400, detail="브랜드를 선택하세요.")
    if not (_DT.fullmatch(fm_dt or "") and _DT.fullmatch(to_dt or "")):
        raise HTTPException(status_code=400, detail="기간 형식 오류 (YYYY-MM-DD)")
    check_session_scope(session, h_id, s_id, shop_id or "ALL")
    try:
        return db.fetch(conn, kind, h_id, s_id, shop_id or "ALL", sbd_st, fm_dt, to_dt)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e
