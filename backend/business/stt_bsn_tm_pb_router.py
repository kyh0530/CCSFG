"""
stt_bsn_tm_pb_router.py  -  시간대별 분석 API (PB 양식)  [CCSFG 2026-11-26]
PB 원본: w_stt_bsn_tm / DB: stt_bsn_tm_pb_db.py
  GET /api/stt-bsn-tm-pb/list?sbt_st=STS(결제시간)·STO(주문시간)
"""

import re

import pyodbc
from fastapi import APIRouter, Depends, HTTPException, Query, Request

from common_db import check_session_scope, get_db
from business import stt_bsn_tm_pb_db as db

router = APIRouter(prefix="/api/stt-bsn-tm-pb", tags=["시간대별 분석"])
_DT = re.compile(r"\d{4}-\d{2}-\d{2}")


@router.get("/list")
def get_list(request: Request, h_id: str = Query(...), s_id: str = Query(...), shop_id: str = Query(...),
             sbt_st: str = Query("STS", description="STS 결제시간 · STO 주문시간"),
             fm_dt: str = Query(...), to_dt: str = Query(...), conn: pyodbc.Connection = Depends(get_db)):
    from main import _get_current_session   # 순환 참조 방지
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    if not h_id:
        raise HTTPException(status_code=400, detail="본사를 선택하세요.")
    if not s_id:
        raise HTTPException(status_code=400, detail="브랜드를 선택하세요.")
    if not shop_id or shop_id == "ALL" or "," in shop_id:
        raise HTTPException(status_code=400, detail="매장을 선택하세요.")
    if sbt_st not in ("STS", "STO"):
        raise HTTPException(status_code=400, detail="sbt_st 는 STS·STO 중 하나")
    if not (_DT.fullmatch(fm_dt or "") and _DT.fullmatch(to_dt or "")):
        raise HTTPException(status_code=400, detail="기간 형식 오류 (YYYY-MM-DD)")
    check_session_scope(session, h_id, s_id, shop_id)
    try:
        return db.fetch(conn, h_id, s_id, shop_id, sbt_st, fm_dt, to_dt)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e
