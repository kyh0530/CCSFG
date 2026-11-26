"""
bsn_svc_crg_pb_router.py  -  봉사료 분석 PB 양식 API  [CCSFG 2026-11-26]
PB 원본: w_bsn_svc_crg_term_rtv / DB: bsn_svc_crg_pb_db.py
  GET /api/bsn-svc-crg-pb/list?kind=list·term (기간) · kind=month (월 fm_mm, 매장 1곳)
"""

import re

import pyodbc
from fastapi import APIRouter, Depends, HTTPException, Query, Request

from common_db import check_session_scope, get_db
from business import bsn_svc_crg_pb_db as db

router = APIRouter(prefix="/api/bsn-svc-crg-pb", tags=["봉사료 분석"])
_DT = re.compile(r"\d{4}-\d{2}-\d{2}")
_MM = re.compile(r"\d{4}-\d{2}")


@router.get("/list")
def get_list(request: Request, kind: str = Query(...), h_id: str = Query(...), s_id: str = Query(...),
             shop_id: str = Query("ALL"), fm_dt: str = Query(""), to_dt: str = Query(""), fm_mm: str = Query(""),
             conn: pyodbc.Connection = Depends(get_db)):
    from main import _get_current_session   # 순환 참조 방지
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    if kind not in db.DW:
        raise HTTPException(status_code=400, detail="kind 값 오류")
    if not h_id:
        raise HTTPException(status_code=400, detail="본사를 선택하세요.")
    if not s_id:
        raise HTTPException(status_code=400, detail="브랜드를 선택하세요.")
    if kind == "month":
        if not shop_id or shop_id == "ALL" or "," in shop_id:
            raise HTTPException(status_code=400, detail="매장을 선택하세요.")
        if not _MM.fullmatch(fm_mm or ""):
            raise HTTPException(status_code=400, detail="월 형식 오류 (YYYY-MM)")
    elif not (_DT.fullmatch(fm_dt or "") and _DT.fullmatch(to_dt or "")):
        raise HTTPException(status_code=400, detail="기간 형식 오류 (YYYY-MM-DD)")
    check_session_scope(session, h_id, s_id, shop_id or "ALL")
    try:
        return db.fetch(conn, kind, h_id, s_id, shop_id or "ALL", fm_dt, to_dt, fm_mm)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e
