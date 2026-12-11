"""
sorder_bsn_mst_mix_router.py  –  매장별 매입비율 API
PB 원본: w_sorder_bsn_mst_mix_rpt / DB: sorder_bsn_mst_mix_db.py
"""

import re

import pyodbc
from fastapi import APIRouter, Depends, HTTPException, Query, Request

from common_db import get_db, require_session_scope
from business.sorder_bsn_mst_mix_db import fetch_mix

router = APIRouter(prefix="/api/sorder-mix", tags=["매장별 매입비율"])
_DT = re.compile(r"\d{4}-\d{2}-\d{2}")


def _get_username(request: Request) -> str:
    from main import _get_current_session   # 순환 참조 방지
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return session.get("username", "")


@router.get("/list")
def get_list(request: Request,
             kind: str = Query("mj", description="mj=중분류, mr=소분류"),
             h_id: str = Query(...), s_id: str = Query(""), b_id: str = Query(""), shop_id: str = Query("ALL"),
             fm_dt: str = Query(...), to_dt: str = Query(...), conn: pyodbc.Connection = Depends(get_db)):
    require_session_scope(request, h_id, s_id, shop_id)
    if kind not in ("mj", "mr"):
        raise HTTPException(status_code=400, detail="분류 구분 오류")
    if not h_id:
        raise HTTPException(status_code=400, detail="본사를 선택하세요.")     # PB f_msg(403)
    if not s_id:
        raise HTTPException(status_code=400, detail="브랜드를 선택하세요.")   # PB f_msg(402)
    if not (_DT.fullmatch(fm_dt) and _DT.fullmatch(to_dt)):
        raise HTTPException(status_code=400, detail="기간 형식 오류 (YYYY-MM-DD)")
    try:
        return fetch_mix(conn, kind, h_id, s_id, "" if b_id in ("", "ALL") else b_id, shop_id or "ALL", fm_dt, to_dt)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e
