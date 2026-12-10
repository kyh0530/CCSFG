"""
stt_bsn_crg_card_router.py  -  카드사별 분석 API (PB 양식)  [CCSFG 2026-12-10]
PB 원본: w_stt_bsn_crg_card / DB: stt_bsn_crg_card_db.py / 화면: frontend/src/SttBsnCrgCard.jsx
  GET /api/stt-bsn-crg-card/list?kind=탭_라디오 (db.DW)
"""

import re

import pyodbc
from fastapi import APIRouter, Depends, HTTPException, Query, Request

from business import stt_bsn_crg_card_db as db
from common_db import check_session_scope, get_db

router = APIRouter(prefix="/api/stt-bsn-crg-card", tags=["카드사별분석"])
_DT = re.compile(r"\d{4}-\d{2}-\d{2}")


@router.get("/list")
def get_list(request: Request, kind: str = Query(..., description="탭_라디오"), h_id: str = Query(...), s_id: str = Query(""),
             b_id: str = Query(""), shop_id: str = Query("ALL"), fm_dt: str = Query(...), to_dt: str = Query(...),
             conn: pyodbc.Connection = Depends(get_db)):
    from main import _get_current_session   # 순환 참조 방지
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    if kind not in db.DW:
        raise HTTPException(status_code=400, detail="kind 값 오류")
    if not h_id:
        raise HTTPException(status_code=400, detail="본사를 선택하세요.")
    if not s_id and kind not in db.NO_BRAND_OK:
        raise HTTPException(status_code=400, detail="브랜드를 선택하세요.")
    if not (_DT.fullmatch(fm_dt or "") and _DT.fullmatch(to_dt or "")):
        raise HTTPException(status_code=400, detail="기간 형식 오류 (YYYY-MM-DD)")
    check_session_scope(session, h_id, s_id, shop_id or "ALL")
    try:
        return db.fetch(conn, kind, h_id, s_id, b_id, shop_id, fm_dt, to_dt)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e
