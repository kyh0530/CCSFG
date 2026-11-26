"""
stt_bsn_gd_pb_router.py  -  상품 분석 PB 양식 탭 API  [CCSFG 2026-11-26]
PB 원본: w_stt_bsn_gd / DB: stt_bsn_gd_pb_db.py
  GET /api/stt-bsn-gd-pb/list?kind=gd·gdh·gdmj·gdmr·tm·shop·shop_day
"""

import re

import pyodbc
from fastapi import APIRouter, Depends, HTTPException, Query, Request

from common_db import check_session_scope, get_db
from business import stt_bsn_gd_pb_db as db

router = APIRouter(prefix="/api/stt-bsn-gd-pb", tags=["상품 분석"])
_DT = re.compile(r"\d{4}-\d{2}-\d{2}")


@router.get("/list")
def get_list(request: Request, kind: str = Query(...), h_id: str = Query(...), s_id: str = Query(...),
             shop_id: str = Query("ALL"), fm_dt: str = Query(...), to_dt: str = Query(...),
             gdh_id: str = Query(""), gdmj_id: str = Query(""), gdmr_id: str = Query(""),
             goods_shop: str = Query("", description="시간대 분석 조회 기준상품: 매장 ID 또는 ALL"),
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
    if not (_DT.fullmatch(fm_dt or "") and _DT.fullmatch(to_dt or "")):
        raise HTTPException(status_code=400, detail="기간 형식 오류 (YYYY-MM-DD)")
    if kind == "tm" and (not shop_id or shop_id == "ALL" or "," in shop_id):
        raise HTTPException(status_code=400, detail="매장을 선택하세요.")   # PB f_msg 401
    check_session_scope(session, h_id, s_id, shop_id or "ALL")
    try:
        return db.fetch(conn, kind, h_id, s_id, shop_id or "ALL", fm_dt, to_dt, gdh_id, gdmj_id, gdmr_id, goods_shop)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e
