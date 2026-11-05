"""
card_loan_compare_router.py  –  카드승인 입금 현황 API  [CCSFG 2026-10-23]
PB 원본: w_card_loan_compare / DB: card_loan_compare_db.py — '일자별 비교 내역' 조회
권한: common_db.check_session_scope (매장 계정은 자기 매장만)
"""

import re
from datetime import date

import pyodbc
from fastapi import APIRouter, Depends, HTTPException, Query, Request

from common_db import check_session_scope, get_db
from business.card_loan_compare_db import LINK_ERR, fetch_day, is_link_error

router = APIRouter(prefix="/api/card-loan", tags=["카드승인 입금 현황"])
_DT = re.compile(r"\d{4}-\d{2}-\d{2}")


def _session(request: Request) -> dict:
    from main import _get_current_session   # 순환 참조 방지
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return session


@router.get("/day")
def get_day(request: Request, h_id: str = Query(..., description="본사 ID"), s_id: str = Query(..., description="브랜드 ID (필수)"),
            shop_id: str = Query(..., description="매장 ID (ALL=전체)"),
            fm_dt: str = Query(..., description="시작일"), to_dt: str = Query(..., description="종료일"),
            conn: pyodbc.Connection = Depends(get_db)):
    session = _session(request)
    if not h_id:
        raise HTTPException(status_code=400, detail="본사를 선택하세요.")    # PB f_msg(403)
    if not s_id:
        raise HTTPException(status_code=400, detail="브랜드를 선택하세요.")  # PB f_msg(402)
    if not shop_id:
        raise HTTPException(status_code=400, detail="매장을 선택하세요.")    # PB f_msg(401)
    if not (_DT.fullmatch(fm_dt or "") and _DT.fullmatch(to_dt or "")):
        raise HTTPException(status_code=400, detail="기간 형식 오류 (YYYY-MM-DD)")
    if fm_dt > to_dt:
        raise HTTPException(status_code=400, detail="시작일이 종료일보다 늦습니다.")
    if (date.fromisoformat(to_dt) - date.fromisoformat(fm_dt)).days > 31:   # PB daysAfter > 31
        raise HTTPException(status_code=400, detail="조회 기간은 1개월을 초과할 수 없습니다.")
    check_session_scope(session, h_id, s_id, shop_id)
    try:
        return fetch_day(conn, h_id, s_id, shop_id, fm_dt, to_dt)
    except Exception as e:
        if is_link_error(e):
            raise HTTPException(status_code=503, detail=LINK_ERR) from e
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e
