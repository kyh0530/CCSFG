"""
카카오톡 상품권 현황 - FastAPI 라우터  [CCSFG 2026-12-10 PB 양식]
화면: frontend/src/KakaoGiftRtv.jsx · DB: KakaoGiftRtv_db.py · PB 원본: w_kakao_bsn_crg_rtv
  GET /api/etcRtv/kakaoGift/list?kind=shopSum·detail·settlement·settlementDetail
"""
import pyodbc
from fastapi import APIRouter, Depends, HTTPException, Query, Request

from common_db import check_session_scope, get_db
from etcRtv import KakaoGiftRtv_db as db

router = APIRouter(prefix="/api/etcRtv/kakaoGift", tags=["카카오톡 상품권 현황"])


@router.get("/list")
def get_list(
    request: Request,
    kind:    str = Query(...,   description="탭"),
    h_id:    str = Query(...,   description="본사 ID"),
    s_id:    str = Query("",    description="브랜드 ID"),
    shop_id: str = Query("ALL", description="매장 ID"),
    fm_dt:   str = Query(...,   description="시작일 YYYY-MM-DD"),
    to_dt:   str = Query(...,   description="종료일 YYYY-MM-DD"),
    conn: pyodbc.Connection = Depends(get_db),
):
    from main import _get_current_session   # 순환 참조 방지
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    if kind not in db.DW:
        raise HTTPException(status_code=400, detail="kind 값 오류")
    if not h_id:
        raise HTTPException(status_code=400, detail="본사를 선택하세요.")
    check_session_scope(session, h_id, s_id, shop_id or "ALL")
    try:
        return db.fetch(conn, kind, h_id, s_id, shop_id or "ALL", fm_dt, to_dt)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e
